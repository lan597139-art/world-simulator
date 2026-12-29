"""M084 人物生命线结构迁移。

06 人物故事线重构为「完整生命线 + 自由时间指针 + 任意时点状态还原」。
新结构写入 ``characters.life_history`` 这一既有 JSON 列：

- ``life_history.life_span``：出生 / 死亡 / 死后终止时间与可配置生命阶段；
- ``life_history.lifeline.nodes``：全部生命经历（新模型）；
- ``life_history.lifeline.entryTime``：当前时间指针（交互态）；
- ``life_history.events``：由节点派生的事件镜像，保留给旧读取方。

迁移目标：
1. 把旧档案的 ``life_history.events[]`` 完整转换为 ``lifeline.nodes[]``，不丢字段；
2. 缺失 ``life_span`` 时补默认生命阶段，出生 / 死亡时间留空，**不擅自推断精确日期或年龄**；
3. 缺失时间指针时按「出生时间 → 最后一个明确时间节点」推导，找不到则留空；
4. 已存在 ``lifeline.nodes`` 的档案原样保留，不做重复迁移（幂等）。
"""

import json
import uuid

from sqlalchemy import text

VERSION = "M084"

_DEFAULT_STAGES = [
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


def _parse_json(value):
    if value is None:
        return None
    if isinstance(value, (dict, list)):
        return value
    if isinstance(value, str):
        text_value = value.strip()
        if not text_value:
            return None
        try:
            return json.loads(text_value)
        except Exception:
            return None
    return None


def _as_str(value) -> str:
    if value is None:
        return ""
    if isinstance(value, str):
        return value.strip()
    return str(value).strip()


def _event_to_node(event: dict) -> dict:
    """旧事件镜像 → 新生命线节点，保留全部原文字段。"""
    node_id = _as_str(event.get("id")) or f"node_{uuid.uuid4().hex}"
    return {
        "id": node_id,
        "title": _as_str(event.get("name")) or "未命名事件",
        "eventTime": _as_str(event.get("startTime")),
        "eventEndTime": _as_str(event.get("endTime")),
        "timeUncertain": bool(event.get("timeUncertain")),
        "eventCategory": _as_str(event.get("eventCategory")),
        "eventDescription": _as_str(event.get("facts")),
        "domain": event.get("domain") if isinstance(event.get("domain"), list) else [],
        "polarity": _as_str(event.get("polarity")),
        "intensity": _as_str(event.get("intensity")),
        "location": _as_str(event.get("location")),
        "age": _as_str(event.get("age")),
        "lifeStage": _as_str(event.get("lifeStage")),
        "relatedCharacters": _as_str(event.get("relatedPeople")),
        "knowledgeAtTheTime": _as_str(event.get("knowledgeAtTheTime")),
        "subjectiveUnderstanding": _as_str(event.get("cognition")),
        "subjectiveExperience": _as_str(event.get("subjectiveExperience")),
        "laterUnderstanding": _as_str(event.get("laterUnderstanding")),
        "cognitionCustom": _as_str(event.get("cognitionCustom")),
        "directResult": _as_str(event.get("directResult")),
        "lifeImpact": _as_str(event.get("lifeImpact")),
        "relationshipImpact": _as_str(event.get("relationshipImpact")),
        "beliefImpact": _as_str(event.get("beliefImpact")),
        "longTermImpact": _as_str(event.get("longTermImpact")),
        "followUpEvents": _as_str(event.get("followUpEvents")),
        "resultCustom": _as_str(event.get("resultCustom")),
        "stateChanges": [],
        "source": _as_str(event.get("source")) or "manual",
        "sourceEventId": _as_str(event.get("source_event_id")) or _as_str(event.get("sourceEventId")),
        "relatedNodeIds": [],
        "createdAt": _as_str(event.get("createdAt")),
        "updatedAt": _as_str(event.get("updatedAt")),
    }


def _default_entry_time(life_span: dict, nodes: list) -> str:
    birth = _as_str(life_span.get("birthTime"))
    if birth:
        return birth
    for node in reversed(nodes):
        event_time = _as_str(node.get("eventTime"))
        if event_time and not node.get("timeUncertain"):
            return event_time
    return ""


def apply(conn):
    rows = conn.execute(text("SELECT id, life_history FROM characters")).fetchall()
    migrated = 0
    for char_id, raw_history in rows:
        data = _parse_json(raw_history)
        # 旧档案可能把 life_history 存成事件数组，统一规整为字典结构。
        if isinstance(data, list):
            data = {"events": data, "deposits": {}}
        if not isinstance(data, dict):
            continue

        life_span = data.get("life_span")
        if not isinstance(life_span, dict):
            life_span = {}
        if not isinstance(life_span.get("stages"), list) or not life_span.get("stages"):
            life_span["stages"] = [dict(stage) for stage in _DEFAULT_STAGES]

        lifeline = data.get("lifeline")
        if not isinstance(lifeline, dict):
            lifeline = {}
        if not isinstance(lifeline.get("nodes"), list) or not lifeline.get("nodes"):
            events = data.get("events")
            if not isinstance(events, list):
                events = []
            nodes = []
            seen = set()
            for event in events:
                if not isinstance(event, dict):
                    continue
                node = _event_to_node(event)
                if node["id"] in seen:
                    continue
                seen.add(node["id"])
                nodes.append(node)
            lifeline["nodes"] = nodes
            if not lifeline.get("entryTime"):
                lifeline["entryTime"] = _default_entry_time(life_span, nodes)

        data["life_span"] = life_span
        data["lifeline"] = lifeline
        # 事件镜像保持原样，不重复写入。
        conn.execute(
            text("UPDATE characters SET life_history = :h WHERE id = :c"),
            {"h": json.dumps(data, ensure_ascii=False), "c": char_id},
        )
        migrated += 1

    if migrated:
        print(f"[M084] 已迁移 {migrated} 个人物档案的生命线结构。")
