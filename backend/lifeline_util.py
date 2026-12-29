"""人物生命线 JSON 结构工具（后端）。

06 人物故事线重构后，`life_history` 承载完整生命线：
- ``life_history.life_span``：出生 / 死亡 / 死后终止时间与可配置生命阶段；
- ``life_history.lifeline``：故事节点（``nodes``）与当前时间指针（``entryTime``）；
- ``life_history.events``：由节点派生的事件镜像，供旧读取方（biography / multipath）兼容使用。

模拟系统产生的新经历统一写入 ``lifeline.nodes``，同时保留事件镜像，
避免模拟过程覆盖种子或已确认的历史节点。
"""

from __future__ import annotations

import uuid
from typing import Any


def ensure_life_history(history: Any) -> dict:
    """归一化 life_history 为字典结构，兼容历史 list 形态（旧档案存的是事件数组）。"""
    if isinstance(history, list):
        result = {"events": [dict(item) if isinstance(item, dict) else item for item in history]}
    elif isinstance(history, dict):
        result = dict(history)
    else:
        result = {}
    if not isinstance(result.get("events"), list):
        result["events"] = []
    if not isinstance(result.get("deposits"), dict):
        result["deposits"] = {}
    lifeline = result.get("lifeline")
    if not isinstance(lifeline, dict):
        lifeline = {}
    if not isinstance(lifeline.get("nodes"), list):
        lifeline["nodes"] = []
    result["lifeline"] = lifeline
    return result


def append_lifeline_node(history: Any, node: dict) -> dict:
    """向 life_history 追加一条生命线节点，并同步事件镜像，返回更新后的字典。"""
    result = ensure_life_history(history)
    lifeline = result["lifeline"]
    lifeline["nodes"] = list(lifeline.get("nodes") or [])
    lifeline["nodes"].append(dict(node))

    # 事件镜像：保留旧读取方所需的字段。
    mirror = {
        "id": node.get("id") or str(uuid.uuid4()),
        "name": node.get("title") or node.get("name") or "未命名事件",
        "startTime": node.get("eventTime") or node.get("startTime") or "",
        "endTime": node.get("eventEndTime") or node.get("endTime") or "",
        "age": node.get("age") or "",
        "lifeStage": node.get("lifeStage") or "",
        "location": node.get("location") or "",
        "relatedPeople": node.get("relatedCharacters") or node.get("relatedPeople") or "",
        "domain": node.get("domain") or [],
        "polarity": node.get("polarity") or "",
        "intensity": node.get("intensity") or "",
        "facts": node.get("eventDescription") or node.get("facts") or "",
        "cognition": node.get("subjectiveUnderstanding") or node.get("cognition") or "",
        "directResult": node.get("directResult") or "",
        "lifeImpact": node.get("lifeImpact") or "",
        "relationshipImpact": node.get("relationshipImpact") or "",
        "beliefImpact": node.get("beliefImpact") or "",
        "longTermImpact": node.get("longTermImpact") or "",
        "source": node.get("source") or "simulation",
        "source_event_id": node.get("sourceEventId") or node.get("source_event_id") or "",
    }
    result["events"] = list(result.get("events") or [])
    result["events"].append(mirror)
    return result


# 与前端 src/character/lifeline.ts 保持一致的默认生命阶段。
DEFAULT_LIFE_STAGES = [
    {"id": "birth", "label": "出生", "minAge": None, "maxAge": 0},
    {"id": "childhood", "label": "童年", "minAge": 0, "maxAge": 12},
    {"id": "adolescence", "label": "少年", "minAge": 12, "maxAge": 18},
    {"id": "youth", "label": "青年", "minAge": 18, "maxAge": 35},
    {"id": "prime", "label": "壮年", "minAge": 35, "maxAge": 50},
    {"id": "middle", "label": "中年", "minAge": 50, "maxAge": 65},
    {"id": "late_middle", "label": "中老年", "minAge": 65, "maxAge": 75},
    {"id": "old", "label": "老年", "minAge": 75, "maxAge": None},
    {"id": "death", "label": "死亡", "minAge": None, "maxAge": None},
    {"id": "posthumous", "label": "死后", "minAge": None, "maxAge": None},
]


def empty_life_history() -> dict:
    """新人物档案的空生命线结构。"""
    return {
        "events": [],
        "deposits": {},
        "life_span": {
            "birthTime": "",
            "deathTime": "",
            "posthumousEndTime": "",
            "stages": [dict(stage) for stage in DEFAULT_LIFE_STAGES],
        },
        "lifeline": {
            "nodes": [],
            "entryTime": "",
            "snapshots": {},
        },
    }
