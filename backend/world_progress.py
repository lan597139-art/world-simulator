"""世界完善进度：按内容类别统计世界建设完整度，输出总体进度与可展开明细。

进度口径只统计真实数据行数与世界本体字段，不虚构评分、不引入灵果消费。
每个类别给出实际值、目标值、完成状态与建议；总体进度为加权平均（上限 100%）。
"""

from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import func
from sqlalchemy.orm import Session

import models
from access import get_world_for_request
from common import utcnow
from database import get_db

router = APIRouter()


def _iso(value):
    if not value:
        return None
    text = value.isoformat()
    return text if value.tzinfo else f"{text}+00:00"


# 类别权重合计 100：基础信息 15 + 人物 15 + 地点 10 + 组织 10 + 关系 10
# + 事件 10 + 资源 10 + 规则 10 + 故事线 10。
METRIC_DEFS: list[dict] = [
    {"key": "basics", "label_zh": "基础信息", "label_en": "Basics", "target": 5, "weight": 15},
    {"key": "characters", "label_zh": "人物", "label_en": "Characters", "target": 3, "weight": 15},
    {"key": "locations", "label_zh": "地点", "label_en": "Locations", "target": 2, "weight": 10},
    {"key": "organizations", "label_zh": "组织", "label_en": "Organizations", "target": 1, "weight": 10},
    {"key": "relationships", "label_zh": "关系", "label_en": "Relationships", "target": 1, "weight": 10},
    {"key": "events", "label_zh": "事件", "label_en": "Events", "target": 2, "weight": 10},
    {"key": "resources", "label_zh": "资源", "label_en": "Resources", "target": 1, "weight": 10},
    {"key": "rules", "label_zh": "规则", "label_en": "Rules", "target": 1, "weight": 10},
    {"key": "stories", "label_zh": "故事线", "label_en": "Storylines", "target": 1, "weight": 10},
]


def _count(db: Session, model, world_id: str) -> int:
    return int(
        db.query(func.count(model.id)).filter(model.world_id == world_id).scalar() or 0
    )


def _status(actual: int, target: int) -> str:
    if actual >= target:
        return "done"
    if actual <= 0:
        return "empty"
    return "partial"


def _basics_actual(world: models.World) -> int:
    filled = 0
    if (world.description or "").strip():
        filled += 1
    if (world.background or "").strip():
        filled += 1
    if (world.map_image_url or "").strip():
        filled += 1
    if (world.world_scale or "").strip():
        filled += 1
    if (world.status or "").strip():
        filled += 1
    return filled


def build_progress(db: Session, world: models.World) -> dict:
    metrics = []
    for defn in METRIC_DEFS:
        if defn["key"] == "basics":
            actual = _basics_actual(world)
        else:
            model = {
                "characters": models.Character,
                "locations": models.Location,
                "organizations": models.Organization,
                "relationships": models.Relationship,
                "events": models.Event,
                "resources": models.Resource,
                "rules": models.WorldRule,
                "stories": models.StoryProject,
            }[defn["key"]]
            actual = _count(db, model, world.id)
        status = _status(actual, defn["target"])
        metrics.append({
            "key": defn["key"],
            "label_zh": defn["label_zh"],
            "label_en": defn["label_en"],
            "actual": actual,
            "target": defn["target"],
            "status": status,
            "weight": defn["weight"],
            "percent": round(min(actual / defn["target"], 1.0) * 100, 1) if defn["target"] else 0.0,
        })

    total_weight = sum(item["weight"] for item in metrics)
    earned = sum(item["weight"] * (item["actual"] / item["target"]) for item in metrics if item["target"])
    percent = round(min(earned / total_weight, 1.0) * 100, 1) if total_weight else 0.0

    incomplete = [item for item in metrics if item["status"] != "done"]
    next_metric = incomplete[0] if incomplete else None
    next_hint = None
    if next_metric:
        next_hint = next_metric["label_zh"] if next_metric["actual"] == 0 else (
            f"{next_metric['label_zh']}（{next_metric['actual']}/{next_metric['target']}）"
        )

    return {
        "world_id": world.id,
        "world_name": world.name,
        "percent": percent,
        "grade": _grade(percent),
        "metrics": metrics,
        "next": next_metric["key"] if next_metric else None,
        "next_hint": next_hint,
        "generated_at": _iso(utcnow()),
    }


def _grade(percent: float) -> str:
    if percent >= 90:
        return "rich"
    if percent >= 60:
        return "developing"
    if percent >= 25:
        return "starting"
    return "empty"


@router.get("/api/worlds/{world_id}/progress")
def world_progress(world_id: str, request: Request, db: Session = Depends(get_db)):
    world = get_world_for_request(db, world_id, request)
    if world is None:
        raise HTTPException(status_code=404, detail="世界不存在")
    return build_progress(db, world)


@router.get("/api/worlds/{world_id}/progress/snapshot")
def world_progress_snapshot(world_id: str, request: Request, db: Session = Depends(get_db)):
    """返回与进度端点一致的精简快照，便于列表页卡片直接展示。"""
    world = get_world_for_request(db, world_id, request)
    if world is None:
        raise HTTPException(status_code=404, detail="世界不存在")
    data = build_progress(db, world)
    return {
        "world_id": data["world_id"],
        "world_name": data["world_name"],
        "percent": data["percent"],
        "grade": data["grade"],
        "next_hint": data["next_hint"],
        "generated_at": data["generated_at"],
    }
