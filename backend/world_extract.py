"""世界库「自然语言 → AI 智能填表」入口。

设计要点
--------
- **AI 是现有编辑系统的填表助手**：每次提取都针对**当前编辑页面**。前端把该页面
  已有的字段结构（字段名、说明、数据类型、下拉选项、多选标签范围）随请求发来，
  后端据此生成提示词、校验并规整 AI 输出。AI 只针对这些字段给出取值，前端再直接
  写回该页面的现有表单。
- **不做全局提取**：不加载全局字段目录，不识别跨模块实体，不做跨页面结果中转。
  一次请求只服务一个页面的一次填表。
- 复用 ``ai_engine`` 的 AI 调用与 BYOK 配置，不另建 AI 通道；AI 不可用时回退到
  基于当前页面选项的关键词匹配（仅作为降级，不做语义推断）。
- 只做「理解 → 取值」，**不写入任何数据**。最终保存仍走各页面原有逻辑。
- 只使用原文明确出现的信息，无法确定的内容留空，严禁编造；字段结构之外的键
  归入 ``unmatched``，绝不强行写入错误字段。
"""

from __future__ import annotations

import json
import os
import re
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ai_engine import ai_config_status, ai_error_message, get_client, get_model
from common import fail, get_world
from database import get_db

router = APIRouter()

TEXT_LIMIT = 12000
# 人物编辑整页约 420 个字段；上限需覆盖「一次填满整页所有标签页」的请求。
MAX_FIELDS = 600

_TYPE_ZH = {"text": "文本", "textarea": "长文本", "select": "选项", "tags": "多选标签", "number": "数值"}

_SHARED_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "shared")
_CATALOG_FILES = ("catalog_world.json", "catalog_structure.json", "catalog_character.json")


def _load_catalog() -> list[dict]:
    """加载字段元数据（仅用于 /extract-catalog 提供页面字段结构，不参与提取）。"""
    fields: list[dict] = []
    for name in _CATALOG_FILES:
        path = os.path.join(_SHARED_DIR, name)
        try:
            with open(path, "r", encoding="utf-8") as handle:
                data = json.load(handle)
            items = data.get("fields")
            if isinstance(items, list):
                fields.extend(item for item in items if isinstance(item, dict) and item.get("key"))
        except Exception as exc:  # pragma: no cover - 元数据缺失时降级
            print(f"字段元数据 {name} 加载失败，相关字段将不可用: {exc}")
    seen: set[str] = set()
    unique: list[dict] = []
    for item in fields:
        key = str(item.get("key") or "").strip()
        if not key or key in seen:
            continue
        seen.add(key)
        unique.append(item)
    return unique


CATALOG_FIELDS: list[dict] = _load_catalog()


def _as_list(value: Any) -> list[str]:
    if isinstance(value, list):
        return [str(item).strip() for item in value if str(item).strip()]
    if isinstance(value, str) and value.strip():
        return [value.strip()]
    return []


def _normalize_fields(raw_fields: Any) -> list[dict]:
    """规整前端发来的当前页面字段结构，只保留可用字段。"""
    if not isinstance(raw_fields, list):
        return []
    out: list[dict] = []
    seen: set[str] = set()
    for raw in raw_fields:
        if not isinstance(raw, dict):
            continue
        key = str(raw.get("key") or "").strip()
        if not key or key in seen:
            continue
        type_ = str(raw.get("type") or "text").strip()
        if type_ not in _TYPE_ZH:
            type_ = "text"
        options: list[dict] = []
        for opt in raw.get("options") or []:
            if not isinstance(opt, dict):
                continue
            opt_id = str(opt.get("id") or "").strip()
            if not opt_id:
                continue
            options.append({"id": opt_id, "label": str(opt.get("label") or opt_id)})
        seen.add(key)
        out.append(
            {
                "key": key,
                "label": str(raw.get("label") or key),
                "type": type_,
                "multi": bool(raw.get("multi")),
                "options": options,
            }
        )
        if len(out) >= MAX_FIELDS:
            break
    return out


def _valid_ids(field: dict) -> set[str]:
    return {opt["id"] for opt in field.get("options") or []}


def _coerce_field_value(field: dict, value: Any) -> Any:
    """按字段类型规整 AI 输出，选项字段只保留字段结构中给出的取值。"""
    type_ = field.get("type") or "text"
    options = _valid_ids(field)
    if type_ == "tags":
        kept = [item for item in _as_list(value) if not options or item in options]
        return kept
    if type_ == "select":
        items = _as_list(value)
        if field.get("multi"):
            return [item for item in items if not options or item in options]
        first = items[0] if items else str(value).strip()
        return first if (not options or first in options) else ""
    if type_ == "number":
        text = str(value).strip()
        try:
            number = float(text)
        except (TypeError, ValueError):
            return ""
        return int(number) if number.is_integer() else number
    return str(value).strip() if value is not None else ""


def _is_empty(value: Any) -> bool:
    if value is None:
        return True
    if isinstance(value, str):
        return not value.strip()
    if isinstance(value, (list, dict)):
        return len(value) == 0
    return False


# ---------------------------------------------------------------------------
# 提示词
# ---------------------------------------------------------------------------

def _render_field(field: dict) -> str:
    key = field["key"]
    label = field.get("label") or key
    type_zh = _TYPE_ZH.get(field.get("type") or "text", "文本")
    options = field.get("options") or []
    if options:
        multi = "可多选" if field.get("multi") else "单选"
        rendered = "、".join(f"{opt['id']}={opt['label']}" for opt in options)
        return f"- {key}（{label}，{type_zh}，{multi}）：{rendered}"
    return f"- {key}（{label}，{type_zh}）"


def _build_prompt(world_name: str, world_desc: str, text: str, fields: list[dict]) -> str:
    parts: list[str] = [
        "你是世界模拟器编辑系统的自然语言填表助手。请理解用户给出的自然语言描述，"
        "并针对下面「当前页面字段结构」中的已有字段，识别描述中对应的信息，给出每个字段的取值。",
        "",
        "【填写原则】",
        "- 理解用户描述：既可以直接提取原文信息，也可以基于原文做有依据的合理推断"
        "（如从出身与经历推断社会身份、从言行推断性格与动机、从事件推断关系变化、"
        "从世界背景推断制度与经济状况）。",
        "- 推断必须有原文依据；姓名、年龄、数字、专有名词等具体事实若原文没有，不要编造，留空。",
        "- 无法确定、也无法合理推断的字段一律省略，不要填默认值。",
        "- 若某个取值只是**合理推断**而非原文直接给出（例如从出身推断身份、从言行推断动机），"
        "请把它同时写入 speculative 列表的键中，便于前端标记为「待确认」，不要当作原文事实直接填入。",
        "- 输出字段的键必须与「当前页面字段结构」中的 key 完全一致，不得自造键名。",
        "- 选项字段只能取字段结构中给出的选项 id；推断结果选最贴近的选项，完全不匹配时留空。",
        "- 不要输出字段结构中不存在的键；若确有必要保留，放入 unmatched。",
        "- 一次填完整页：描述涉及多个模块时，把各模块的字段都填上，不要只填其中一个模块。",
        "",
        f"【世界】{world_name}｜{world_desc}",
        "",
        "【用户描述】",
        text[:TEXT_LIMIT],
        "",
        "【当前页面字段结构】",
        "\n".join(_render_field(field) for field in fields),
        "",
        "【输出格式】严格 JSON，不要输出任何解释文字：",
        '{"summary":"对整段描述的一句话概括","values":{字段键:取值},"unmatched":{无法匹配的键:取值},'
        '"speculative":[只能推测、需用户确认的字段键]}',
        "",
        "【取值约定】",
        "- 文本/长文本为字符串；多选标签与多选选项为字符串数组；单选选项为字符串；数值为数字。",
        "- speculative 为字符串数组，只包含 values 中那些「靠推断得到、原文未直接表述」的字段键；"
        "原文直接给出的字段不要放进 speculative。",
        "- 原文没有对应信息、且无法合理推断的字段一律省略，不要填默认值。",
    ]
    return "\n".join(parts)


# ---------------------------------------------------------------------------
# AI 调用
# ---------------------------------------------------------------------------

def _require_ai():
    status = ai_config_status()
    if not status["configured"]:
        fail(503, "AI_NOT_CONFIGURED", status.get("message") or "未配置 API Key，无法调用 AI")
    return get_client()


def _normalize_values(raw_values: Any, fields: list[dict]) -> tuple[dict[str, Any], dict[str, Any]]:
    """按字段结构规整 values，返回 (可映射取值, 无法匹配的键值)。"""
    if not isinstance(raw_values, dict):
        return {}, {}
    by_key = {field["key"]: field for field in fields}
    mapped: dict[str, Any] = {}
    unmatched: dict[str, Any] = {}
    for key, value in raw_values.items():
        key = str(key)
        field = by_key.get(key)
        if field is None:
            if not _is_empty(value):
                unmatched[key] = value
            continue
        coerced = _coerce_field_value(field, value)
        if _is_empty(coerced):
            continue
        mapped[key] = coerced
    return mapped, unmatched


def _normalize_speculative(raw_values: Any, fields: list[dict], mapped: dict[str, Any]) -> list[str]:
    """规整「只能推测、需用户确认」的字段键：只保留确实给出取值、且属于当前字段结构的键。"""
    if not isinstance(raw_values, list):
        return []
    by_key = {field["key"]: field for field in fields}
    speculative: list[str] = []
    for item in raw_values:
        key = str(item).strip()
        # 只标注真正给出取值、且能映射到当前字段结构的键，避免 AI 误标不存在的键。
        if key in by_key and not _is_empty(mapped.get(key)):
            if key not in speculative:
                speculative.append(key)
    return speculative


def _ai_extract(world_name: str, world_desc: str, text: str, fields: list[dict]) -> dict[str, Any]:
    _require_ai()
    prompt = _build_prompt(world_name, world_desc, text, fields)
    # 提取不做自动重试：单块超时就尽快放弃，让其余分块结果先落到表单；
    # 否则 SDK 默认重试 2 次会把一次 60 秒超时拖成 3 分钟。
    client = get_client().with_options(max_retries=0)
    response = client.chat.completions.create(
        model=get_model(),
        messages=[{"role": "user", "content": prompt}],
        response_format={"type": "json_object"},
        temperature=0.2,
        timeout=75.0,
    )
    data = json.loads(response.choices[0].message.content or "{}")
    if not isinstance(data, dict):
        return {}
    values, unmatched_raw = _normalize_values(data.get("values"), fields)
    unmatched_fields, _ = _normalize_values(data.get("unmatched"), fields)
    unmatched = dict(unmatched_raw)
    for key, value in unmatched_fields.items():
        unmatched.setdefault(key, value)
    speculative = _normalize_speculative(data.get("speculative"), fields, values)
    return {
        "summary": str(data.get("summary") or "")[:500],
        "values": values,
        "unmatched": unmatched,
        "speculative": speculative,
    }


# ---------------------------------------------------------------------------
# 规则回退（无 AI Key 时，基于当前页面选项做保守的关键词匹配）
# ---------------------------------------------------------------------------

def _heuristic_extract(text: str, fields: list[dict]) -> dict[str, Any]:
    clean = re.sub(r"<[^>]+>", "", text).strip()
    values: dict[str, Any] = {}
    for field in fields:
        type_ = field.get("type") or "text"
        if type_ not in ("select", "tags"):
            continue
        options = field.get("options") or []
        if not options:
            continue
        hits: list[str] = []
        for opt in options:
            label = str(opt.get("label") or "").strip()
            if label and label in clean:
                hits.append(str(opt.get("id")))
        if not hits:
            continue
        if field.get("multi") or type_ == "tags":
            values[field["key"]] = hits
        else:
            values[field["key"]] = hits[0]
    return {
        "summary": clean[:200],
        "values": values,
        "unmatched": {},
        # 规则回退只做选项关键词的精确匹配，命中即原文直接给出，不存在推测项。
        "speculative": [],
    }


# ---------------------------------------------------------------------------
# 接口
# ---------------------------------------------------------------------------

@router.post("/api/world-library/extract")
def extract_world_description(payload: dict, db: Session = Depends(get_db)):
    """针对当前编辑页面做一次自然语言智能填表提取：只返回该页面字段的取值，不写库。"""
    text = str(payload.get("text") or "").strip()
    if len(text) < 10:
        fail(422, "TOO_SHORT", "描述太短，至少写几句再提取")

    fields = _normalize_fields(payload.get("fields"))
    if not fields:
        fail(422, "NO_FIELDS", "当前页面没有可填充的字段")

    world_id = str(payload.get("world_id") or "").strip()
    world = get_world(db, world_id) if world_id else None
    world_name = world.name if world else ""
    world_desc = (world.description or "") if world else ""

    engine = "heuristic"
    warning = ""
    result: dict[str, Any] = {}
    try:
        result = _ai_extract(world_name, world_desc, text, fields)
        if result.get("values"):
            engine = "ai"
    except HTTPException as exc:
        result = {}
        warning = str(exc.detail or "")
    except Exception as exc:
        # AI 失败时仍保留规则回退，但把原因带回前端，避免用户误以为「没有可填内容」。
        warning = ai_error_message(exc)
        print(f"当前页面 AI 填表失败，改用规则回退: {exc}")

    if not result:
        result = _heuristic_extract(text, fields)

    return {
        "engine": engine,
        "summary": result.get("summary", ""),
        "values": result.get("values", {}),
        "unmatched": result.get("unmatched", {}),
        # speculative：只能推测、需用户确认的字段键，前端据此标记「待确认」。
        "speculative": result.get("speculative", []),
        "warning": warning,
    }


@router.get("/api/world-library/extract-catalog")
def world_extract_catalog():
    """当前各编辑页面的字段元数据：前端按 page / form 过滤出页面字段结构。"""
    return {"fields": CATALOG_FIELDS}
